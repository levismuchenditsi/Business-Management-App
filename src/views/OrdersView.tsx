import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Banknote,
  CheckCircle2,
  ClipboardList,
  Pencil,
  Plus,
  Search,
  Ship,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  PurchaseOrderStatus,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import {
  cancelPurchaseOrder,
  deleteStockPurchase,
  markPurchaseOrderArrived,
  markPurchaseOrderShipped,
} from '../db/database';
import {
  computeCashTiedUpInTransit,
  getPurchaseOrderStatus,
  getPurchaseOrderStatusLabel,
  getPurchasePaymentSummary,
  getPurchaseSourceLabel,
  getPurchaseSourceType,
  isPurchaseInTransit,
  isPurchaseOverdue,
  isPurchaseStockArrived,
} from '../utils/accounting';
import { formatNairobiDate, getNairobiTodayDate } from '../utils/format';
import { formatKsh, parseWholeInt } from '../utils/money';

interface OrdersViewProps {
  purchases: StockPurchase[];
  supplierPayments: SupplierPayment[];
  stockAdjustments: StockAdjustment[];
  onAddStockPurchase: () => void;
  onEditPurchase: (purchase: StockPurchase) => void;
  onPaySupplier: (purchase: StockPurchase) => void;
}

type OrderFilterTab = 'all' | 'ordered' | 'shipped' | 'arrived' | 'cancelled' | 'overdue';

export const OrdersView: React.FC<OrdersViewProps> = ({
  purchases,
  supplierPayments,
  onAddStockPurchase,
  onEditPurchase,
  onPaySupplier,
}) => {
  const today = useMemo(() => getNairobiTodayDate(), []);
  const [statusFilter, setStatusFilter] = useState<OrderFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Mark as Shipped modal state
  const [shipTarget, setShipTarget] = useState<StockPurchase | null>(null);
  const [shippedDate, setShippedDate] = useState(today);
  const [shipBusy, setShipBusy] = useState(false);

  // Mark as Arrived modal state
  const [arriveTarget, setArriveTarget] = useState<StockPurchase | null>(null);
  const [arrivalDate, setArrivalDate] = useState(today);
  const [receivedQtys, setReceivedQtys] = useState<Record<number, string>>({});
  const [shortfallReason, setShortfallReason] = useState('');
  const [arriveError, setArriveError] = useState<string | null>(null);
  const [arriveBusy, setArriveBusy] = useState(false);

  // Cancel order inline confirm state
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  // Delete order inline confirm state
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const handleConfirmDelete = async (purchaseId: string) => {
    setDeleteBusy(true);
    try {
      const res = await deleteStockPurchase(purchaseId);
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.reason || 'Could not delete this order.',
        });
      } else {
        setFeedback({ type: 'success', text: 'Order deleted and stock updated.' });
      }
      setDeleteTargetId(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete order.',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const summary = useMemo(() => {
    const { cashTiedUpInTransit, inTransitOrdersCount } = computeCashTiedUpInTransit(
      purchases,
      supplierPayments
    );
    let orderedCount = 0;
    let shippedCount = 0;
    let arrivedCount = 0;
    let cancelledCount = 0;
    let overdueCount = 0;

    for (const pur of purchases) {
      const st = getPurchaseOrderStatus(pur);
      if (st === 'ordered') orderedCount += 1;
      else if (st === 'shipped') shippedCount += 1;
      else if (st === 'arrived' || st === 'received') arrivedCount += 1;
      else if (st === 'cancelled') cancelledCount += 1;

      if (isPurchaseOverdue(pur, today).isOverdue) {
        overdueCount += 1;
      }
    }

    return {
      cashTiedUpInTransit,
      inTransitOrdersCount,
      orderedCount,
      shippedCount,
      arrivedCount,
      cancelledCount,
      overdueCount,
    };
  }, [purchases, supplierPayments, today]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...purchases]
      .filter((pur) => {
        const st: PurchaseOrderStatus = getPurchaseOrderStatus(pur);
        const overdueInfo = isPurchaseOverdue(pur, today);

        if (statusFilter === 'ordered' && st !== 'ordered') return false;
        if (statusFilter === 'shipped' && st !== 'shipped') return false;
        if (statusFilter === 'arrived' && !isPurchaseStockArrived(pur)) return false;
        if (statusFilter === 'cancelled' && st !== 'cancelled') return false;
        if (statusFilter === 'overdue' && !overdueInfo.isOverdue) return false;

        if (!q) return true;
        const supMatch = pur.supplierName.toLowerCase().includes(q);
        const refMatch = pur.supplierReference.toLowerCase().includes(q);
        const notesMatch = pur.notes.toLowerCase().includes(q);
        const itemMatch = pur.items.some(
          (i) => i.productName.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)
        );
        return supMatch || refMatch || notesMatch || itemMatch;
      })
      .sort((a, b) => {
        const aInTransit = isPurchaseInTransit(a);
        const bInTransit = isPurchaseInTransit(b);
        if (aInTransit !== bInTransit) return aInTransit ? -1 : 1;
        const aDate = a.orderDate || a.purchaseDate;
        const bDate = b.orderDate || b.purchaseDate;
        if (aDate !== bDate) return bDate.localeCompare(aDate);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [purchases, statusFilter, searchQuery, today]);

  const openMarkShipped = (pur: StockPurchase) => {
    setShipTarget(pur);
    setShippedDate(today);
    setFeedback(null);
  };

  const handleConfirmShipped = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipTarget) return;
    setShipBusy(true);
    try {
      await markPurchaseOrderShipped(shipTarget.id, shippedDate || today);
      setFeedback({
        type: 'success',
        text: `Marked order ${shipTarget.supplierReference || shipTarget.supplierName || 'purchase'} as Shipped.`,
      });
      setShipTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to mark order as shipped.',
      });
    } finally {
      setShipBusy(false);
    }
  };

  const openMarkArrived = (pur: StockPurchase) => {
    setArriveTarget(pur);
    setArrivalDate(today);
    const initialMap: Record<number, string> = {};
    pur.items.forEach((item, idx) => {
      initialMap[idx] = String(item.quantity);
    });
    setReceivedQtys(initialMap);
    setShortfallReason('');
    setArriveError(null);
  };

  const arriveShortfallSummary = useMemo(() => {
    if (!arriveTarget) return { hasShortfall: false, totalOrdered: 0, totalReceived: 0, totalShort: 0 };
    let totalOrdered = 0;
    let totalReceived = 0;
    arriveTarget.items.forEach((item, idx) => {
      totalOrdered += item.quantity;
      const rec = Math.min(
        item.quantity,
        Math.max(0, parseWholeInt(receivedQtys[idx] ?? String(item.quantity), 0))
      );
      totalReceived += rec;
    });
    const totalShort = Math.max(0, totalOrdered - totalReceived);
    return {
      hasShortfall: totalShort > 0,
      totalOrdered,
      totalReceived,
      totalShort,
    };
  }, [arriveTarget, receivedQtys]);

  const handleConfirmArrived = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arriveTarget) return;
    setArriveError(null);

    const minOrderDate = arriveTarget.orderDate || arriveTarget.purchaseDate;
    if (arrivalDate < minOrderDate) {
      setArriveError(`Arrival date cannot be earlier than order date (${formatNairobiDate(minOrderDate)}).`);
      return;
    }

    if (arriveShortfallSummary.hasShortfall && !shortfallReason.trim()) {
      setArriveError('Enter a reason for the missing units so the stock adjustment is documented.');
      return;
    }

    setArriveBusy(true);
    try {
      const lines = arriveTarget.items.map((item, idx) => {
        const parsed = parseWholeInt(receivedQtys[idx] ?? String(item.quantity), 0);
        if (parsed > item.quantity) {
          throw new Error(
            `Received quantity for ${item.productName} cannot exceed ordered quantity (${item.quantity}).`
          );
        }
        return {
          lineIndex: idx,
          productId: item.productId,
          receivedQty: Math.max(0, parsed),
          shortageReason: parsed < item.quantity ? shortfallReason.trim() : undefined,
        };
      });

      const res = await markPurchaseOrderArrived({
        purchaseId: arriveTarget.id,
        arrivalDate,
        lines,
      });

      const batchCount = res.batchesCreated.length;
      const shortfallCount = res.shortfallAdjustments.length;

      setFeedback({
        type: 'success',
        text:
          shortfallCount > 0
            ? `Order arrived on ${formatNairobiDate(arrivalDate)}. Created ${batchCount} FIFO batch${batchCount === 1 ? '' : 'es'} and recorded ${shortfallCount} shortage adjustment${shortfallCount === 1 ? '' : 's'}.`
            : `Order arrived on ${formatNairobiDate(arrivalDate)}. Created ${batchCount} FIFO batch${batchCount === 1 ? '' : 'es'} in stock.`,
      });
      setArriveTarget(null);
    } catch (err) {
      setArriveError(err instanceof Error ? err.message : 'Unable to mark order as arrived.');
    } finally {
      setArriveBusy(false);
    }
  };

  const handleConfirmCancel = async (purchaseId: string) => {
    setCancelBusy(true);
    try {
      await cancelPurchaseOrder(purchaseId, cancelReason.trim() || undefined);
      setCancelTargetId(null);
      setCancelReason('');
      setFeedback({
        type: 'success',
        text: 'Order marked as Cancelled. No stock batches were created.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to cancel order.',
      });
    } finally {
      setCancelBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Purchase Orders &amp; Transit
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track local &amp; import orders, cash tied up before arrival, and overdue deliveries
          </p>
        </div>

        <button
          type="button"
          onClick={onAddStockPurchase}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>New Purchase / Order</span>
        </button>
      </div>

      {/* Overdue Alert Banner */}
      {summary.overdueCount > 0 && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <div className="font-bold text-amber-950 dark:text-amber-200">
                {summary.overdueCount} purchase order{summary.overdueCount === 1 ? '' : 's'} overdue by 7+ days
              </div>
              <div className="text-amber-900 dark:text-amber-300">
                Expected arrival passed more than 7 days ago. Confirm arrival if received, or follow
                up with your supplier.
              </div>
            </div>
          </div>
          {statusFilter !== 'overdue' && (
            <button
              type="button"
              onClick={() => setStatusFilter('overdue')}
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg bg-[#0B1528] dark:bg-amber-600 px-3.5 text-xs font-semibold text-white whitespace-nowrap"
            >
              Show Overdue ({summary.overdueCount})
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Cash Tied Up in Transit</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
            {formatKsh(summary.cashTiedUpInTransit)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Paid before arrival (not stock or expense)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Orders in Transit</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-sky-700 dark:text-sky-400">
            {summary.inTransitOrdersCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary.orderedCount} ordered · {summary.shippedCount} shipped
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Overdue (7+ days)</div>
          <div
            className={`mt-1 font-mono tabular-nums text-lg font-bold ${
              summary.overdueCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {summary.overdueCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Past expected arrival by 7+ days
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Arrived / Received</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {summary.arrivedCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary.cancelledCount} cancelled
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {[
            { id: 'all' as const, label: `All (${purchases.length})` },
            { id: 'ordered' as const, label: `Ordered (${summary.orderedCount})` },
            { id: 'shipped' as const, label: `Shipped (${summary.shippedCount})` },
            { id: 'overdue' as const, label: `Overdue (${summary.overdueCount})` },
            { id: 'arrived' as const, label: `Arrived / Received (${summary.arrivedCount})` },
            { id: 'cancelled' as const, label: `Cancelled (${summary.cancelledCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                  : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {purchases.length > 0 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search supplier, reference, product name, or SKU..."
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] pl-10 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Order Cards */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center space-y-2">
          <ClipboardList className="mx-auto h-8 w-8 text-slate-400" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {purchases.length === 0 ? 'No purchases or orders yet' : 'No matching orders'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Record a Local purchase or an Import (Sea / Air) order to track deliveries and stock
            arrivals.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((pur) => {
            const sourceType = getPurchaseSourceType(pur);
            const sourceLabel = getPurchaseSourceLabel(sourceType);
            const orderStatus = getPurchaseOrderStatus(pur);
            const orderStatusLabel = getPurchaseOrderStatusLabel(pur);
            const inTransit = isPurchaseInTransit(pur);
            const arrived = isPurchaseStockArrived(pur);
            const overdueInfo = isPurchaseOverdue(pur, today);
            const paySummary = getPurchasePaymentSummary(pur, supplierPayments);
            const receivedByProd = new Map(
              (pur.receivedItems ?? []).map((ri) => [ri.productId, ri])
            );

            return (
              <div
                key={pur.id}
                className={`rounded-2xl border bg-white dark:bg-[#111E36] p-4 space-y-3 ${
                  overdueInfo.isOverdue
                    ? 'border-amber-300 dark:border-amber-800/80'
                    : orderStatus === 'cancelled'
                      ? 'border-slate-200 dark:border-slate-800 opacity-80'
                      : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          orderStatus === 'cancelled'
                            ? 'text-slate-500 dark:text-slate-400'
                            : arrived
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : overdueInfo.isOverdue
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-sky-700 dark:text-sky-400'
                        }`}
                      >
                        {orderStatusLabel}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        {sourceLabel}
                      </span>
                      {pur.supplierReference && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {pur.supplierReference}
                          </span>
                        </>
                      )}
                      {overdueInfo.isOverdue && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            Overdue by {overdueInfo.daysPastExpected} days
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      {pur.supplierName || 'Direct Supplier Purchase'}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Order date: {formatNairobiDate(pur.orderDate || pur.purchaseDate)}</span>
                      {pur.expectedArrivalDate && (
                        <span>Expected: {formatNairobiDate(pur.expectedArrivalDate)}</span>
                      )}
                      {pur.shippedDate && (
                        <span>Shipped: {formatNairobiDate(pur.shippedDate)}</span>
                      )}
                      {arrived && pur.arrivalDate && (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          Arrived: {formatNairobiDate(pur.arrivalDate)}
                        </span>
                      )}
                      {orderStatus === 'cancelled' && pur.cancelledDate && (
                        <span>
                          Cancelled: {formatNairobiDate(pur.cancelledDate)}
                          {pur.cancelReason ? ` (${pur.cancelReason})` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Order Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {orderStatus === 'ordered' && sourceType !== 'local' && (
                      <button
                        type="button"
                        onClick={() => openMarkShipped(pur)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 px-3 text-xs font-semibold text-sky-900 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/40 whitespace-nowrap"
                      >
                        <Ship className="h-3.5 w-3.5" />
                        <span>Mark as shipped</span>
                      </button>
                    )}

                    {inTransit && (
                      <button
                        type="button"
                        onClick={() => openMarkArrived(pur)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Mark as arrived</span>
                      </button>
                    )}

                    {orderStatus !== 'cancelled' && paySummary.outstandingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => onPaySupplier(pur)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B1528] dark:bg-slate-800 px-3 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap"
                      >
                        <Banknote className="h-3.5 w-3.5" />
                        <span>Pay ({formatKsh(paySummary.outstandingBalance)})</span>
                      </button>
                    )}

                    {inTransit && cancelTargetId !== pur.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTargetId(null);
                          setCancelTargetId(pur.id);
                          setCancelReason('');
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400 whitespace-nowrap"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onEditPurchase(pur)}
                      aria-label="Edit order"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>

                    {deleteTargetId !== pur.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelTargetId(null);
                          setDeleteTargetId(pur.id);
                        }}
                        aria-label="Delete order"
                        className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-slate-500 dark:text-slate-400 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-950/30 dark:hover:text-red-400 dark:hover:border-red-900/60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {deleteTargetId === pur.id && (
                  <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="text-xs font-semibold text-red-900 dark:text-red-200">
                      Delete this order permanently? Any unused stock batches and initial payment
                      records for it will also be removed.
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={deleteBusy}
                        onClick={() => void handleConfirmDelete(pur.id)}
                        className="min-h-[38px] rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {deleteBusy ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(null)}
                        className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Keep
                      </button>
                    </div>
                  </div>
                )}

                {cancelTargetId === pur.id && (
                  <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25 p-3 space-y-2.5">
                    <div className="text-xs font-semibold text-red-900 dark:text-red-200">
                      Cancel this purchase order? No stock batches will be created.
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Optional cancellation reason"
                        className="flex-1 min-h-[38px] rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white focus:outline-none"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={cancelBusy}
                          onClick={() => void handleConfirmCancel(pur.id)}
                          className="min-h-[38px] rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {cancelBusy ? 'Cancelling...' : 'Confirm Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTargetId(null)}
                          className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          Keep Order
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Product Lines */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {pur.items.map((item, idx) => {
                    const recLine = pur.receivedItems?.[idx] ?? receivedByProd.get(item.productId);
                    const hasLineShortfall = recLine && recLine.shortfallQty > 0;
                    return (
                      <div
                        key={`${pur.id}-${idx}`}
                        className="flex items-center justify-between gap-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {item.productName}{' '}
                            <span className="font-mono text-slate-400">({item.sku})</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {item.quantity} ordered @ {formatKsh(item.landedCostPerUnit)} landed/unit
                            {hasLineShortfall && (
                              <span className="ml-2 text-amber-700 dark:text-amber-400 font-semibold">
                                · Arrived {recLine.receivedQty} (Shortage {recLine.shortfallQty})
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                          {formatKsh(item.lineLandedCostTotal)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Payment & Notes Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
                  <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    Total {formatKsh(paySummary.totalAmount)} ·{' '}
                    {inTransit ? 'Paid in transit' : 'Paid'}{' '}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatKsh(paySummary.amountPaid)}
                    </span>
                    {paySummary.outstandingBalance > 0 && (
                      <>
                        {' '}
                        · Balance{' '}
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          {formatKsh(paySummary.outstandingBalance)}
                        </span>
                      </>
                    )}
                  </div>
                  {pur.notes && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-md">
                      {pur.notes}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mark as Shipped Modal */}
      {shipTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mark order as shipped"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setShipTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Truck className="h-5 w-5 text-sky-600 dark:text-sky-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Mark Order as Shipped
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShipTarget(null)}
                aria-label="Close modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmShipped(e)} className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Confirm the shipped date for{' '}
                <strong>{shipTarget.supplierName || 'this order'}</strong>. Stock does not increase
                until the order arrives.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Shipped Date (EAT)
                </label>
                <input
                  type="date"
                  required
                  value={shippedDate}
                  onChange={(e) => setShippedDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShipTarget(null)}
                  className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={shipBusy}
                  className="min-h-[40px] rounded-xl bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {shipBusy ? 'Saving...' : 'Confirm Shipped'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark as Arrived Modal */}
      {arriveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mark order as arrived"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          onClick={() => setArriveTarget(null)}
        >
          <div
            className="flex max-h-[92vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Confirm Order Arrival
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Creates FIFO batches dated the arrival date &amp; moves cash out of transit
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArriveTarget(null)}
                aria-label="Close arrival modal"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleConfirmArrived(e)}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
            >
              {arriveError && (
                <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                  {arriveError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Arrival Date (EAT) — becomes FIFO batch date
                </label>
                <input
                  type="date"
                  required
                  value={arrivalDate}
                  onChange={(e) => setArrivalDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Quantities Received per Product
                </div>
                {arriveTarget.items.map((item, idx) => {
                  const recStr = receivedQtys[idx] ?? String(item.quantity);
                  const recNum = parseWholeInt(recStr, 0);
                  const diff = item.quantity - recNum;

                  return (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B1528]/70 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.productName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          Ordered: {item.quantity} · Landed {formatKsh(item.landedCostPerUnit)}/unit
                        </div>
                        {diff > 0 && (
                          <div className="mt-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            Shortfall: {diff} unit{diff === 1 ? '' : 's'}
                          </div>
                        )}
                      </div>

                      <div className="w-28 shrink-0">
                        <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Arrived Qty
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={item.quantity}
                          step={1}
                          required
                          value={recStr}
                          onChange={(e) =>
                            setReceivedQtys((prev) => ({
                              ...prev,
                              [idx]: e.target.value.replace(/[^0-9]/g, ''),
                            }))
                          }
                          className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-1.5 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {arriveShortfallSummary.hasShortfall && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-amber-950 dark:text-amber-200">
                    Shortage detected: {arriveShortfallSummary.totalShort} missing unit
                    {arriveShortfallSummary.totalShort === 1 ? '' : 's'}
                  </div>
                  <p className="text-[11px] text-amber-900 dark:text-amber-300 leading-relaxed">
                    Only {arriveShortfallSummary.totalReceived} unit
                    {arriveShortfallSummary.totalReceived === 1 ? '' : 's'} will enter FIFO stock.
                    The {arriveShortfallSummary.totalShort} missing unit
                    {arriveShortfallSummary.totalShort === 1 ? '' : 's'} will be recorded as a
                    Stock Adjustment so inventory reconciliation balances.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-amber-950 dark:text-amber-200 mb-1">
                      Shortage Reason *
                    </label>
                    <input
                      type="text"
                      required
                      value={shortfallReason}
                      onChange={(e) => setShortfallReason(e.target.value)}
                      placeholder="e.g. 2 units missing on arrival / damaged in transit"
                      className="w-full min-h-[40px] rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#0B1528] px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setArriveTarget(null)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={arriveBusy}
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {arriveBusy ? 'Saving Arrival...' : 'Confirm Arrived & Add Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
