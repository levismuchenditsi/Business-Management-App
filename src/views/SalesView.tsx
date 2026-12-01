import React, { useMemo, useState } from 'react';
import { Banknote, Plus, RotateCcw, Search, ShoppingBag } from 'lucide-react';
import type {
  CustomerReturn,
  Sale,
  SalePayment,
  SalePaymentMethod,
  SaleReversal,
} from '../types/business';
import { getSaleNetMetrics } from '../utils/reconciliation';
import { isDateInRange } from '../utils/dashboard';
import { formatNairobiDateTime } from '../utils/format';
import { formatKsh } from '../utils/money';
import { SaleDetailModal } from '../components/SaleDetailModal';

interface SalesViewProps {
  sales: Sale[];
  salePayments: SalePayment[];
  saleReversals: SaleReversal[];
  customerReturns: CustomerReturn[];
  onNewSale: () => void;
  onEditSale: (sale: Sale) => void;
  onReceivePayment: (sale: Sale) => void;
  onRecordReturn: (sale?: Sale) => void;
}

type StatusFilter = 'all_active' | 'unpaid' | 'paid' | 'reversed';

export const SalesView: React.FC<SalesViewProps> = ({
  sales,
  salePayments,
  saleReversals,
  customerReturns,
  onNewSale,
  onEditSale,
  onReceivePayment,
  onRecordReturn,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | SalePaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all_active');
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);

  const selectedSale = useMemo(
    () => sales.find((s) => s.id === selectedSaleId) ?? null,
    [sales, selectedSaleId]
  );

  const selectedPayments = useMemo(() => {
    if (!selectedSale) return [];
    return salePayments
      .filter((p) => p.saleId === selectedSale.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [salePayments, selectedSale]);

  const selectedReturns = useMemo(() => {
    if (!selectedSale) return [];
    return customerReturns
      .filter((r) => r.saleId === selectedSale.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [customerReturns, selectedSale]);

  const selectedReversal = useMemo(() => {
    if (!selectedSale?.reversalId) return null;
    return saleReversals.find((r) => r.id === selectedSale.reversalId) ?? null;
  }, [saleReversals, selectedSale]);

  const netBySaleId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getSaleNetMetrics>>();
    for (const s of sales) {
      map.set(s.id, getSaleNetMetrics(s, customerReturns));
    }
    return map;
  }, [sales, customerReturns]);

  const effectiveRange = useMemo(() => {
    const from = dateFrom || null;
    const to = dateTo || null;
    if (from && to && from > to) return { start: to, end: from };
    return { start: from, end: to };
  }, [dateFrom, dateTo]);

  const activeSummary = useMemo(() => {
    let revenue = 0;
    let cogs = 0;
    let grossProfit = 0;
    let outstanding = 0;
    let activeCount = 0;

    for (const s of sales) {
      if (s.status !== 'active') continue;
      if (!isDateInRange(s.saleDate, effectiveRange.start, effectiveRange.end)) continue;
      const net = netBySaleId.get(s.id)!;
      activeCount += 1;
      revenue += net.netRevenue;
      cogs += net.netCogs;
      grossProfit += net.netGrossProfit;
      outstanding += net.netOutstandingBalance;
    }

    return { activeCount, revenue, cogs, grossProfit, outstanding };
  }, [sales, netBySaleId, effectiveRange]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...sales]
      .filter((s) => {
        const net = netBySaleId.get(s.id)!;
        if (statusFilter === 'all_active' && s.status !== 'active') return false;
        if (statusFilter === 'unpaid' && (s.status !== 'active' || net.netOutstandingBalance <= 0)) {
          return false;
        }
        if (statusFilter === 'paid' && (s.status !== 'active' || net.netOutstandingBalance > 0)) {
          return false;
        }
        if (statusFilter === 'reversed' && s.status !== 'reversed') return false;

        if ((effectiveRange.start || effectiveRange.end) && !isDateInRange(s.saleDate, effectiveRange.start, effectiveRange.end)) {
          return false;
        }
        if (methodFilter !== 'all' && s.paymentMethod !== methodFilter) return false;

        if (!q) return true;
        return (
          s.saleRef.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.items.some(
            (i) => i.productName.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)
          )
        );
      })
      .sort(
        (a, b) =>
          b.saleDateTime.localeCompare(a.saleDateTime) || b.createdAt.localeCompare(a.createdAt)
      );
  }, [sales, netBySaleId, searchQuery, effectiveRange, methodFilter, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Sales</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Net of customer returns · FIFO COGS &amp; balance tracking
          </p>
        </div>

        <div className="flex items-center gap-2">
          {sales.some((s) => s.status === 'active') && (
            <button
              type="button"
              onClick={() => onRecordReturn()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Return</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewSale}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Sale</span>
          </button>
        </div>
      </div>

      {/* Totals Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Net Revenue ({activeSummary.activeCount})
          </div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
            {formatKsh(activeSummary.revenue)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Net FIFO COGS</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
            {formatKsh(activeSummary.cogs)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Gross Profit</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {formatKsh(activeSummary.grossProfit)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Outstanding Balance</div>
          <div
            className={`mt-1 font-mono tabular-nums text-lg font-bold ${
              activeSummary.outstanding > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatKsh(activeSummary.outstanding)}
          </div>
        </div>
      </section>

      {/* Search & Filters */}
      {sales.length > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ref, customer, item..."
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] pl-10 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 lg:col-span-2">
              <input
                type="date"
                aria-label="Filter sales from date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
              <span className="text-xs text-slate-400 shrink-0">to</span>
              <input
                type="date"
                aria-label="Filter sales to date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0"
                >
                  Clear
                </button>
              )}
            </div>

            <select
              value={methodFilter}
              aria-label="Filter by payment method"
              onChange={(e) => setMethodFilter(e.target.value as 'all' | SalePaymentMethod)}
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
            >
              <option value="all">All Payment Methods</option>
              <option value="Cash">Cash</option>
              <option value="M-Pesa">M-Pesa</option>
              <option value="Bank transfer">Bank transfer</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'all_active' as const, label: 'Active Sales' },
              { id: 'unpaid' as const, label: 'Unpaid / Partial' },
              { id: 'paid' as const, label: 'Paid in Full' },
              { id: 'reversed' as const, label: 'Reversed' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                    : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sales List */}
      {sales.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center space-y-3">
          <ShoppingBag className="mx-auto h-8 w-8 text-slate-400" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            No sales recorded yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Record a multi-product sale with Cash, M-Pesa, Bank transfer, or partial credit. FIFO
            batch costs are deducted automatically.
          </p>
          <button
            type="button"
            onClick={onNewSale}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Record First Sale</span>
          </button>
        </div>
      ) : filteredSales.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No sales match the selected filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSales.map((sale) => {
            const net = netBySaleId.get(sale.id)!;
            const totalQty = sale.items.reduce((acc, i) => acc + i.quantity, 0);
            const itemsSummary = sale.items
              .map((i) => `${i.productName} × ${i.quantity}`)
              .join(', ');

            return (
              <div
                key={sale.id}
                onClick={() => setSelectedSaleId(sale.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedSaleId(sale.id);
                  }
                }}
                className={`cursor-pointer rounded-2xl border p-4 space-y-3 transition ${
                  sale.status === 'reversed'
                    ? 'border-slate-200/80 dark:border-slate-800/70 bg-slate-100/70 dark:bg-[#111E36]/50 opacity-80'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {sale.saleRef}
                      </span>{' '}
                      · {formatNairobiDateTime(sale.saleDateTime)} · {sale.paymentMethod}
                      {sale.status === 'reversed' ? ' · Reversed' : ''}
                      {net.returnsCount > 0 ? ` · ${net.returnsCount} return(s)` : ''}
                    </div>
                    <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white truncate">
                      {sale.customerName || 'Walk-in Customer'}
                    </h2>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {totalQty} unit{totalQty === 1 ? '' : 's'} — {itemsSummary}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                      {formatKsh(net.netRevenue)}
                    </div>
                    <div
                      className={`font-mono tabular-nums text-xs font-semibold ${
                        sale.status === 'reversed'
                          ? 'text-slate-500 dark:text-slate-400'
                          : net.netOutstandingBalance > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {sale.status === 'reversed'
                        ? 'Reversed'
                        : net.netOutstandingBalance > 0
                          ? `Bal ${formatKsh(net.netOutstandingBalance)}`
                          : 'Paid'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
                  <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    COGS {formatKsh(net.netCogs)} · Profit{' '}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatKsh(net.netGrossProfit)}
                    </span>{' '}
                    ({net.netMarginPct}%)
                  </div>

                  {sale.status === 'active' && net.netOutstandingBalance > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReceivePayment(sale);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 transition whitespace-nowrap"
                    >
                      <Banknote className="h-3.5 w-3.5" />
                      <span>Receive Payment</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SaleDetailModal
        sale={selectedSale}
        payments={selectedPayments}
        returnsForSale={selectedReturns}
        reversal={selectedReversal}
        onClose={() => setSelectedSaleId(null)}
        onEdit={onEditSale}
        onReceivePayment={onReceivePayment}
        onRecordReturn={(s) => onRecordReturn(s)}
      />
    </div>
  );
};
