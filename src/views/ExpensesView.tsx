import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Edit2,
  FolderCog,
  Image as ImageIcon,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CustomerReturn,
  EntryKind,
  ExpenseCategory,
  ExpenseEntry,
  ExpenseReversal,
  Sale,
  SalePaymentMethod,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { reverseAndDeleteExpense } from '../db/database';
import {
  computeProfitSummary,
  getPurchaseOrderStatus,
  getPurchaseOrderStatusLabel,
  getPurchasePaymentSummary,
  getPurchaseSourceLabel,
  getPurchaseSourceType,
} from '../utils/accounting';
import { isDateInRange } from '../utils/dashboard';
import { formatNairobiDate, formatNairobiDateTime } from '../utils/format';
import { formatKsh } from '../utils/money';

interface ExpensesViewProps {
  expenses: ExpenseEntry[];
  expenseCategories: ExpenseCategory[];
  expenseReversals: ExpenseReversal[];
  purchases: StockPurchase[];
  supplierPayments: SupplierPayment[];
  sales: Sale[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  onAddExpense: (kind?: EntryKind) => void;
  onEditExpense: (entry: ExpenseEntry) => void;
  onManageCategories: () => void;
  onPaySupplier: (purchase: StockPurchase) => void;
  onOpenLedger: () => void;
}

type ExpenseSubTab = 'operating' | 'other' | 'suppliers' | 'reversals';
type StatusFilter = 'active' | 'reversed' | 'all';

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  expenses,
  expenseCategories,
  expenseReversals,
  purchases,
  supplierPayments,
  sales,
  customerReturns,
  stockAdjustments,
  onAddExpense,
  onEditExpense,
  onManageCategories,
  onPaySupplier,
  onOpenLedger,
}) => {
  const [subTab, setSubTab] = useState<ExpenseSubTab>('operating');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState<'all' | SalePaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [otherKindFilter, setOtherKindFilter] = useState<'all' | 'other_income' | 'other_expense'>(
    'all'
  );

  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<ExpenseEntry | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const categoryNameById = useMemo(
    () => new Map(expenseCategories.map((c) => [c.id, c.name])),
    [expenseCategories]
  );

  const effectiveRange = useMemo(() => {
    const from = dateFrom || null;
    const to = dateTo || null;
    if (from && to && from > to) return { start: to, end: from };
    return { start: from, end: to };
  }, [dateFrom, dateTo]);

  const profitSummary = useMemo(() => {
    const hasRange = Boolean(effectiveRange.start || effectiveRange.end);
    const salesInRange = hasRange
      ? sales.filter((s) => isDateInRange(s.saleDate, effectiveRange.start, effectiveRange.end))
      : sales;
    const expensesInRange = hasRange
      ? expenses.filter((e) => isDateInRange(e.date, effectiveRange.start, effectiveRange.end))
      : expenses;
    const adjustmentsInRange = hasRange
      ? stockAdjustments.filter((a) =>
          isDateInRange(a.adjustmentDate, effectiveRange.start, effectiveRange.end)
        )
      : stockAdjustments;

    return computeProfitSummary({
      sales: salesInRange,
      customerReturns,
      expenses: expensesInRange,
      stockAdjustments: adjustmentsInRange,
    });
  }, [sales, customerReturns, expenses, stockAdjustments, effectiveRange]);

  const purchaseRows = useMemo(() => {
    return purchases
      .filter((pur) => getPurchaseOrderStatus(pur) !== 'cancelled')
      .map((pur) => ({
        purchase: pur,
        summary: getPurchasePaymentSummary(pur, supplierPayments),
      }))
      .sort((a, b) => {
        if (
          (a.summary.outstandingBalance > 0) !==
          (b.summary.outstandingBalance > 0)
        ) {
          return a.summary.outstandingBalance > 0 ? -1 : 1;
        }
        return b.purchase.purchaseDate.localeCompare(a.purchase.purchaseDate);
      });
  }, [purchases, supplierPayments]);

  const totalSupplierPayable = useMemo(
    () => purchaseRows.reduce((acc, r) => acc + r.summary.outstandingBalance, 0),
    [purchaseRows]
  );

  const unpaidPurchaseCount = useMemo(
    () => purchaseRows.filter((r) => r.summary.outstandingBalance > 0).length,
    [purchaseRows]
  );

  const filterCategories = useMemo(() => {
    if (subTab === 'operating') {
      return expenseCategories
        .filter((c) => c.entryKind === 'operating_expense')
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    return expenseCategories
      .filter((c) => c.entryKind === 'other_income' || c.entryKind === 'other_expense')
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [expenseCategories, subTab]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...expenses]
      .filter((e) => {
        if (subTab === 'operating' && e.entryKind !== 'operating_expense') return false;
        if (subTab === 'other') {
          if (e.entryKind === 'operating_expense') return false;
          if (otherKindFilter !== 'all' && e.entryKind !== otherKindFilter) return false;
        }
        if (statusFilter !== 'all' && e.status !== statusFilter) return false;
        if (
          (effectiveRange.start || effectiveRange.end) &&
          !isDateInRange(e.date, effectiveRange.start, effectiveRange.end)
        ) {
          return false;
        }
        if (categoryFilter !== 'all' && e.categoryId !== categoryFilter) return false;
        if (methodFilter !== 'all' && e.paymentMethod !== methodFilter) return false;
        if (!q) return true;

        const resolvedCat = (categoryNameById.get(e.categoryId) ?? e.categoryName).toLowerCase();
        return (
          e.entryRef.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          resolvedCat.includes(q) ||
          e.recipient.toLowerCase().includes(q) ||
          e.referenceNumber.toLowerCase().includes(q) ||
          e.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [
    expenses,
    subTab,
    otherKindFilter,
    statusFilter,
    effectiveRange,
    categoryFilter,
    methodFilter,
    searchQuery,
    categoryNameById,
  ]);

  const sortedSupplierPayments = useMemo(
    () => [...supplierPayments].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [supplierPayments]
  );

  const sortedReversals = useMemo(
    () => [...expenseReversals].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [expenseReversals]
  );

  const handleConfirmDelete = async () => {
    if (!confirmDeleteEntry) return;
    try {
      await reverseAndDeleteExpense(
        confirmDeleteEntry.id,
        deleteReason.trim() || 'Deleted from Expenses'
      );
      setFeedback(`Reversed ${confirmDeleteEntry.entryRef}. Historical audit trail preserved.`);
      setConfirmDeleteEntry(null);
      setDeleteReason('');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to reverse entry.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Expenses &amp; Payables
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Operating expenses, non-operating items, categories &amp; supplier settlements
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onManageCategories}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FolderCog className="h-4 w-4" />
            <span>Categories</span>
          </button>
          <button
            type="button"
            onClick={onOpenLedger}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <ReceiptText className="h-4 w-4" />
            <span>View Ledger</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onAddExpense(subTab === 'other' ? 'other_income' : 'operating_expense')
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{subTab === 'other' ? 'Add Other Item' : 'Add Expense'}</span>
          </button>
        </div>
      </div>

      {/* Profit Accounting Strip */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Gross Profit</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
              {formatKsh(profitSummary.grossProfit)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Operating Expenses</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-red-600 dark:text-red-400">
              - {formatKsh(profitSummary.operatingExpenses)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Other Income</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-emerald-700 dark:text-emerald-400">
              + {formatKsh(profitSummary.otherIncome)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Other Expenses</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-red-600 dark:text-red-400">
              - {formatKsh(profitSummary.otherExpenses)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Write-offs (Damaged/Lost)</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-amber-600 dark:text-amber-400">
              - {formatKsh(profitSummary.inventoryWriteOffs)}
            </div>
          </div>
          <div className="border-t sm:border-t-0 sm:border-l border-slate-100 dark:border-slate-800 pt-2 sm:pt-0 sm:pl-3">
            <div className="text-slate-500 dark:text-slate-400">Net Profit</div>
            <div
              className={`mt-1 font-mono tabular-nums text-lg font-bold ${
                profitSummary.netProfit >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatKsh(profitSummary.netProfit)}
            </div>
          </div>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-2">
          Net profit = Gross profit − Operating expenses + Other income − Other expenses −
          Inventory write-offs. Purchase shipping/acquisition costs stay in inventory landed cost
          and hit COGS only when sold.
        </div>
      </section>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 dark:text-emerald-300 font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          {
            id: 'operating' as const,
            label: `Operating (${expenses.filter((e) => e.entryKind === 'operating_expense' && e.status === 'active').length})`,
          },
          {
            id: 'other' as const,
            label: `Other Income / Exp (${expenses.filter((e) => e.entryKind !== 'operating_expense' && e.status === 'active').length})`,
          },
          {
            id: 'suppliers' as const,
            label: `Supplier Payments (${unpaidPurchaseCount} due)`,
          },
          {
            id: 'reversals' as const,
            label: `Reversals (${expenseReversals.length})`,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setCategoryFilter('all');
            }}
            className={`min-h-[38px] shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters for Operating & Other Tabs */}
      {(subTab === 'operating' || subTab === 'other') && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search description, recipient, ref..."
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] pl-10 pr-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 sm:col-span-2 lg:col-span-1">
              <input
                type="date"
                aria-label="Filter expenses from date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-w-0 flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
              />
              <span className="text-xs text-slate-400 shrink-0">-</span>
              <input
                type="date"
                aria-label="Filter expenses to date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-w-0 flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              aria-label="Filter by category"
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
            >
              <option value="all">All categories</option>
              {filterCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                value={methodFilter}
                aria-label="Filter by payment method"
                onChange={(e) => setMethodFilter(e.target.value as 'all' | SalePaymentMethod)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="all">All methods</option>
                <option value="Cash">Cash</option>
                <option value="M-Pesa">M-Pesa</option>
                <option value="Bank transfer">Bank transfer</option>
                <option value="Other">Other</option>
              </select>

              <select
                value={statusFilter}
                aria-label="Filter by status"
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="reversed">Reversed</option>
                <option value="all">All</option>
              </select>
            </div>
          </div>

          {(dateFrom || dateTo) && (
            <div className="flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span>
                Profit &amp; expense totals filtered for{' '}
                <strong className="font-mono">
                  {effectiveRange.start || 'start'} → {effectiveRange.end || 'present'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Clear dates
              </button>
            </div>
          )}
        </div>
      )}

      {subTab === 'other' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {[
              { id: 'all' as const, label: 'All Non-Operating' },
              { id: 'other_income' as const, label: 'Other Income' },
              { id: 'other_expense' as const, label: 'Other Expenses' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOtherKindFilter(f.id)}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold border transition ${
                  otherKindFilter === f.id
                    ? 'border-emerald-600 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onAddExpense('other_income')}
              className="min-h-[36px] rounded-xl border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              + Other Income
            </button>
            <button
              type="button"
              onClick={() => onAddExpense('other_expense')}
              className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              + Other Expense
            </button>
          </div>
        </div>
      )}

      {/* List for Operating / Other */}
      {(subTab === 'operating' || subTab === 'other') && (
        <div className="space-y-2.5">
          {filteredEntries.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {expenses.length === 0 ? 'No entries recorded yet' : 'No matching entries'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {subTab === 'operating'
                  ? 'Record shop rent, transport, packaging, utilities, or other operating costs.'
                  : 'Track non-operating income or expenses separately from operating expenses.'}
              </p>
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const catName = categoryNameById.get(entry.categoryId) ?? entry.categoryName;
              const isReversed = entry.status === 'reversed';
              return (
                <div
                  key={entry.id}
                  className={`rounded-2xl border bg-white dark:bg-[#111E36] p-4 transition ${
                    isReversed
                      ? 'border-slate-200/70 dark:border-slate-800/60 opacity-65'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {entry.entryRef}
                        </span>
                        <span>·</span>
                        <span>{formatNairobiDate(entry.date)}</span>
                        <span>·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {catName}
                        </span>
                        <span>·</span>
                        <span>{entry.paymentMethod}</span>
                        {entry.entryKind === 'other_income' && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Other Income
                            </span>
                          </>
                        )}
                        {entry.entryKind === 'other_expense' && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                              Other Expense
                            </span>
                          </>
                        )}
                        {isReversed && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-red-600 dark:text-red-400">
                              Reversed
                              {entry.replacedByEntryRef ? ` → ${entry.replacedByEntryRef}` : ''}
                            </span>
                          </>
                        )}
                      </div>

                      <h3
                        className={`mt-1 text-sm font-semibold ${
                          isReversed
                            ? 'line-through text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {entry.description}
                      </h3>

                      {(entry.recipient || entry.referenceNumber || entry.notes) && (
                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {[
                            entry.recipient &&
                              `${entry.entryKind === 'other_income' ? 'From' : 'To'}: ${entry.recipient}`,
                            entry.referenceNumber && `Ref: ${entry.referenceNumber}`,
                            entry.notes,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right mr-1">
                        <div
                          className={`font-mono tabular-nums text-base font-bold ${
                            isReversed
                              ? 'line-through text-slate-400'
                              : entry.entryKind === 'other_income'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {entry.entryKind === 'other_income' ? '+ ' : ''}
                          {formatKsh(entry.amount)}
                        </div>
                      </div>

                      {entry.receiptPhotoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setPhotoPreviewUrl(entry.receiptPhotoDataUrl!)}
                          aria-label="View receipt photo"
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <ImageIcon className="h-4 w-4" />
                        </button>
                      )}

                      {!isReversed && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditExpense(entry)}
                            aria-label={`Edit ${entry.entryRef}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteEntry(entry);
                              setDeleteReason('');
                            }}
                            aria-label={`Delete ${entry.entryRef}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Supplier Payments Tab */}
      {subTab === 'suppliers' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Total Unpaid Supplier Payables
              </div>
              <div className="mt-0.5 font-mono tabular-nums text-xl font-bold text-amber-600 dark:text-amber-400">
                {formatKsh(totalSupplierPayable)}
              </div>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Settling supplier balances updates purchase status without creating duplicate expenses.
            </div>
          </div>

          <div className="space-y-2.5">
            {purchaseRows.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No stock purchases recorded yet.
              </div>
            ) : (
              purchaseRows.map(({ purchase, summary }) => (
                <div
                  key={purchase.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatNairobiDate(purchase.purchaseDate)} ·{' '}
                      {getPurchaseSourceLabel(getPurchaseSourceType(purchase))} (
                      {getPurchaseOrderStatusLabel(purchase)})
                      {purchase.supplierReference ? ` · ${purchase.supplierReference}` : ''} ·{' '}
                      <span
                        className={`font-semibold capitalize ${
                          summary.outstandingBalance === 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {summary.paymentStatus}
                      </span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                      {purchase.supplierName || 'Direct Supplier Purchase'}
                    </div>
                    <div className="mt-0.5 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      Bill {formatKsh(summary.totalAmount)} · Paid {formatKsh(summary.amountPaid)} ·
                      Balance{' '}
                      <span
                        className={
                          summary.outstandingBalance > 0
                            ? 'font-bold text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {formatKsh(summary.outstandingBalance)}
                      </span>
                    </div>
                  </div>

                  {summary.outstandingBalance > 0 && (
                    <button
                      type="button"
                      onClick={() => onPaySupplier(purchase)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shrink-0"
                    >
                      <Banknote className="h-4 w-4" />
                      <span>Pay Supplier</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {sortedSupplierPayments.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Recorded Supplier Payments
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedSupplierPayments.map((sp) => (
                  <div
                    key={sp.id}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        <span className="font-mono">{sp.paymentRef}</span> ·{' '}
                        {sp.supplierName || 'Supplier'}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {formatNairobiDate(sp.paymentDate)} · {sp.paymentMethod}
                        {sp.supplierReference ? ` · ${sp.supplierReference}` : ''}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                      {formatKsh(sp.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Reversals Audit Tab */}
      {subTab === 'reversals' && (
        <div className="space-y-2.5">
          {sortedReversals.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No expense edits or deletions have been reversed yet.
            </div>
          ) : (
            sortedReversals.map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {rev.originalEntryRef}{' '}
                    {rev.replacementEntryRef ? `→ ${rev.replacementEntryRef}` : '(Deleted)'}
                  </div>
                  <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                    {formatNairobiDateTime(rev.createdAt)} · {rev.reversalType.toUpperCase()} ·{' '}
                    {rev.reason}
                  </div>
                </div>
                <div className="font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                  Reversed {formatKsh(rev.reversedAmount)}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Confirm Reversal Delete Dialog */}
      {confirmDeleteEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setConfirmDeleteEntry(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Reverse &amp; Delete {confirmDeleteEntry.entryRef}?
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                This marks <strong>{confirmDeleteEntry.description}</strong> (
                <span className="font-mono">{formatKsh(confirmDeleteEntry.amount)}</span>) as
                reversed and creates a permanent audit reversal record instead of silently erasing
                history.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Reason for deletion (optional)
              </label>
              <input
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g. Duplicate entry"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteEntry(null)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="min-h-[42px] rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirm Reversal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Photo Viewer */}
      {photoPreviewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPhotoPreviewUrl(null)}
        >
          <div
            className="relative max-w-lg w-full rounded-2xl bg-white dark:bg-[#111E36] p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPhotoPreviewUrl(null)}
              aria-label="Close receipt preview"
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={photoPreviewUrl}
              alt="Expense receipt"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
